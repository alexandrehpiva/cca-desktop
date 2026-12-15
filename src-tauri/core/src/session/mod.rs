//! Conversa com o `cca` no modo do app (`--events jsonl`): um comando de longa duração que escreve eventos,
//! um por linha, e espera respostas na entrada padrão (docs/contract-cca.md, protocolo do app).
//!
//! O que é seguro fica aqui, no nativo: o nonce da confirmação nunca sai deste crate (a tela recebe só um número
//! de pedido), o código de confirmação do login só atravessa para a entrada do processo, e a janela nunca monta
//! um argumento: ela escolhe uma `Operation` que este módulo valida.

pub mod browser;
mod flow;
mod operation;
mod protocol;

use serde::Serialize;
use serde_json::Value;

pub use flow::{Command, Effects, FlowOptions, run_flow};
pub use operation::{AccountClass, Operation, OperationError};

/// O que a janela recebe enquanto o comando roda. Sem nonce, sem código, sem texto desconhecido do `cca`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum UiEvent {
    /// O `cca` pede que a pessoa confirme. `request_id` liga a resposta a este pedido e a nenhum outro.
    ConfirmRequired {
        request_id: u64,
        method: String,
        action: String,
        summary: String,
        timeout_seconds: u32,
    },
    Confirmed,
    Started {
        id: String,
        label: String,
        class: Option<String>,
        replace: bool,
        steps: Vec<String>,
    },
    /// O endereço de login foi validado (só https) e o app tentou abrir o navegador.
    BrowserUrl {
        purpose: String,
        url: String,
        host: String,
        opened: bool,
    },
    CodeRequired {
        purpose: String,
        optional: bool,
    },
    CodeReceived {
        purpose: String,
    },
    MeasurementLogin,
    Stored {
        id: String,
        label: String,
        class: Option<String>,
        replaced: bool,
    },
    Failed {
        stage: String,
        code: String,
        message: String,
    },
}

/// Como o comando terminou.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(
    tag = "status",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
pub enum SessionEnd {
    /// Deu certo; `result` é o resultado do `cca`, sem texto de segredo.
    Completed { result: Value },
    /// O `cca` recusou ou falhou. `cca_code` é o código estável; `reason` o motivo de `not-confirmed`.
    Failed {
        cca_code: Option<String>,
        reason: Option<String>,
        message: Option<String>,
    },
    /// A pessoa cancelou.
    Cancelled,
    /// Passou do prazo do app e o processo foi encerrado.
    TimedOut,
}
