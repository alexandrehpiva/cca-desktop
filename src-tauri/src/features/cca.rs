//! Comandos que a tela usa para falar com o `cca`. A tela não executa nada: só pede estes comandos.

use std::collections::BTreeMap;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use cca_core::client::insights::OverrideValue;
use cca_core::client::locate::{is_executable_file, locate_cca, process_path};
use cca_core::client::wsl::list_distributions;
use cca_core::client::{CcaClient, Compatibility};
use cca_core::contracts::UsageReport;
use cca_core::error::{CcaError, CcaErrorCode};
use cca_core::runner::{LaunchError, ProcessRunner, RunOptions, SystemLauncher};
use cca_core::status::StatusReport;
use cca_core::transport::CcaEnvironment;
use serde_json::Value;
use tauri::State;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Platform {
    Windows,
    Other,
}

impl Platform {
    const fn current() -> Self {
        if cfg!(windows) {
            Self::Windows
        } else {
            Self::Other
        }
    }
}

/// O que a pessoa escolheu nas configurações; vazio significa "achar sozinho".
#[derive(Debug, Clone, Default)]
pub struct EnvironmentChoice {
    /// macOS: caminho do `cca` escolhido à mão.
    pub executable: Option<String>,
    /// Windows: distribuição do WSL onde o `cca` está.
    pub distribution: Option<String>,
}

#[derive(Default)]
pub struct CcaState {
    choice: Mutex<EnvironmentChoice>,
}

impl CcaState {
    pub(super) fn choice(&self) -> EnvironmentChoice {
        self.choice
            .lock()
            .map(|choice| choice.clone())
            .unwrap_or_default()
    }
}

/// Onde o `cca` roda: dentro do WSL no Windows; no macOS, o executável escolhido ou o primeiro achado.
fn resolve_environment(
    platform: Platform,
    choice: &EnvironmentChoice,
    path_var: Option<&std::ffi::OsStr>,
    home: Option<&Path>,
    is_executable: impl Fn(&Path) -> bool,
) -> CcaEnvironment {
    match platform {
        Platform::Windows => CcaEnvironment::Wsl {
            distribution: choice.distribution.clone(),
        },
        Platform::Other => {
            let program = choice
                .executable
                .clone()
                .or_else(|| {
                    locate_cca(path_var, home, is_executable)
                        .map(|found| found.to_string_lossy().into_owned())
                })
                .unwrap_or_else(|| "cca".to_owned());
            CcaEnvironment::Native { program }
        }
    }
}

fn home_dir() -> Option<PathBuf> {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
}

/// O ambiente onde o `cca` roda e o lançador que o executa, a partir da escolha da pessoa.
pub(super) fn environment_for(choice: &EnvironmentChoice) -> (CcaEnvironment, SystemLauncher) {
    let path_var: Option<OsString> = std::env::var_os("PATH");
    let home = home_dir();
    let environment = resolve_environment(
        Platform::current(),
        choice,
        path_var.as_deref(),
        home.as_deref(),
        is_executable_file,
    );
    let path = process_path(path_var.as_deref(), home.as_deref())
        .map(|joined| joined.to_string_lossy().into_owned());
    (environment, SystemLauncher { path })
}

pub(super) fn client_for(choice: &EnvironmentChoice) -> CcaClient<ProcessRunner<SystemLauncher>> {
    let (environment, launcher) = environment_for(choice);
    CcaClient::new(ProcessRunner::new(environment, launcher))
}

/// Roda o trabalho bloqueante (processo filho) fora da thread da interface.
pub(super) async fn off_the_ui_thread<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, CcaError> + Send + 'static,
) -> Result<T, CcaError> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .unwrap_or_else(|_| Err(CcaError::new(CcaErrorCode::EnvironmentUnavailable)))
}

#[tauri::command]
pub async fn cca_status(state: State<'_, CcaState>, live: bool) -> Result<StatusReport, CcaError> {
    let choice = state.choice();
    off_the_ui_thread(move || client_for(&choice).status(live)).await
}

#[tauri::command]
pub async fn cca_probe(state: State<'_, CcaState>) -> Result<Compatibility, CcaError> {
    let choice = state.choice();
    off_the_ui_thread(move || client_for(&choice).probe()).await
}

/// Tokens do período, somados pelo cca. Com `refresh` falso, só o que o cca já guardou.
#[tauri::command]
pub async fn cca_usage_tokens(
    state: State<'_, CcaState>,
    from: String,
    to: String,
    refresh: bool,
) -> Result<UsageReport, CcaError> {
    let choice = state.choice();
    off_the_ui_thread(move || client_for(&choice).usage_tokens(&from, &to, refresh)).await
}

/// O histórico de decisões da troca automática (`auto decisions`), da mais nova para a mais antiga.
#[tauri::command]
pub async fn cca_auto_decisions(state: State<'_, CcaState>, limit: u32) -> Result<Value, CcaError> {
    let choice = state.choice();
    off_the_ui_thread(move || client_for(&choice).auto_decisions(limit)).await
}

/// O que a troca automática faria agora, sem medir de novo; `with` simula ajustes que ainda não foram salvos.
/// O núcleo confere cada chave e cada valor antes de montar o comando.
#[tauri::command]
pub async fn cca_auto_simulate(
    state: State<'_, CcaState>,
    with: Option<BTreeMap<String, OverrideValue>>,
) -> Result<Value, CcaError> {
    let choice = state.choice();
    let overrides: BTreeMap<String, String> = with
        .unwrap_or_default()
        .iter()
        .map(|(key, value)| (key.clone(), value.as_text()))
        .collect();
    off_the_ui_thread(move || client_for(&choice).auto_simulate(&overrides)).await
}

/// Só no Windows há o que listar; nos outros sistemas a lista é vazia.
#[tauri::command]
pub async fn cca_list_distributions() -> Result<Vec<String>, CcaError> {
    if Platform::current() != Platform::Windows {
        return Ok(Vec::new());
    }
    off_the_ui_thread(|| {
        list_distributions(&SystemLauncher::default(), &RunOptions::default()).map_err(|failure| {
            CcaError::new(match failure {
                LaunchError::TimedOut => CcaErrorCode::TimedOut,
                LaunchError::Cancelled => CcaErrorCode::Cancelled,
                LaunchError::NotFound | LaunchError::Unavailable => {
                    CcaErrorCode::EnvironmentUnavailable
                }
            })
        })
    })
    .await
}

/// Guarda a escolha da pessoa (nome da distribuição ou caminho do `cca`); vazio volta ao automático.
#[tauri::command]
pub fn cca_choose_environment(
    state: State<'_, CcaState>,
    executable: Option<String>,
    distribution: Option<String>,
) {
    let clean = |value: Option<String>| {
        value
            .map(|text| text.trim().to_owned())
            .filter(|text| !text.is_empty())
    };
    if let Ok(mut choice) = state.choice.lock() {
        *choice = EnvironmentChoice {
            executable: clean(executable),
            distribution: clean(distribution),
        };
    }
}

#[cfg(test)]
mod tests {
    use std::ffi::OsStr;

    use super::*;

    #[test]
    fn given_windows_when_resolving_then_cca_runs_inside_the_chosen_wsl_distribution() {
        let choice = EnvironmentChoice {
            executable: Some("/ignored/cca".to_owned()),
            distribution: Some("Ubuntu".to_owned()),
        };

        let environment = resolve_environment(Platform::Windows, &choice, None, None, |_| false);

        assert_eq!(
            environment,
            CcaEnvironment::Wsl {
                distribution: Some("Ubuntu".to_owned())
            }
        );
    }

    #[test]
    fn given_macos_with_a_chosen_executable_when_resolving_then_the_choice_wins() {
        let choice = EnvironmentChoice {
            executable: Some("/custom/cca".to_owned()),
            distribution: None,
        };

        let environment = resolve_environment(Platform::Other, &choice, None, None, |_| true);

        assert_eq!(
            environment,
            CcaEnvironment::Native {
                program: "/custom/cca".to_owned()
            }
        );
    }

    #[test]
    fn given_macos_without_a_choice_when_resolving_then_it_searches_and_falls_back_to_the_bare_name()
     {
        let found = resolve_environment(
            Platform::Other,
            &EnvironmentChoice::default(),
            Some(OsStr::new("/bin")),
            Some(Path::new("/home/user")),
            |path| path == Path::new("/home/user/.local/bin/cca"),
        );
        let missing = resolve_environment(
            Platform::Other,
            &EnvironmentChoice::default(),
            None,
            None,
            |_| false,
        );

        assert_eq!(
            found,
            CcaEnvironment::Native {
                program: "/home/user/.local/bin/cca".to_owned()
            }
        );
        assert_eq!(
            missing,
            CcaEnvironment::Native {
                program: "cca".to_owned()
            }
        );
    }
}
