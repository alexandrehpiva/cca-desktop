//! Confere se o Claude Code está instalado no ambiente onde o `cca` roda (assistente de primeiro uso).

use serde::Serialize;

use super::redact::sanitize;
use crate::runner::{LaunchError, Launcher, RunOptions};
use crate::transport::{CcaEnvironment, Tool};

const VERSION_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(10);

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClaudeProbe {
    pub installed: bool,
    /// Número da versão, quando o `claude --version` o informou.
    pub version: Option<String>,
}

/// A saída é do tipo `2.1.5 (Claude Code)`: só o primeiro item, e só se parecer um número de versão.
fn version_of(stdout: &str) -> Option<String> {
    let first = stdout.split_whitespace().next()?;
    let looks_like_version = first.chars().next().is_some_and(|c| c.is_ascii_digit())
        && first
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || ".-+".contains(c));
    looks_like_version.then(|| sanitize(first))
}

pub fn probe_claude(environment: &CcaEnvironment, launcher: &dyn Launcher) -> ClaudeProbe {
    let invocation = environment.invocation_of(Tool::Claude, &["--version"]);
    let absent = ClaudeProbe {
        installed: false,
        version: None,
    };
    match launcher.launch(&invocation, &RunOptions::with_timeout(VERSION_TIMEOUT)) {
        Ok(output) if output.exit_code == 0 => ClaudeProbe {
            installed: true,
            version: version_of(&output.stdout),
        },
        // Dentro do WSL o shell avisa "não encontrado" com o código 127; a máquina sem WSL é `NotFound`.
        Ok(_) | Err(LaunchError::NotFound | LaunchError::Unavailable) => absent,
        Err(LaunchError::TimedOut | LaunchError::Cancelled) => absent,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::runner::CcaOutput;
    use crate::transport::Invocation;

    struct Answers(Result<CcaOutput, LaunchError>);

    impl Launcher for Answers {
        fn launch(&self, _: &Invocation, _: &RunOptions) -> Result<CcaOutput, LaunchError> {
            self.0.clone()
        }
    }

    fn native() -> CcaEnvironment {
        CcaEnvironment::Native {
            program: "cca".to_owned(),
        }
    }

    fn says(exit_code: i32, stdout: &str) -> Answers {
        Answers(Ok(CcaOutput {
            exit_code,
            stdout: stdout.to_owned(),
            stderr: String::new(),
        }))
    }

    #[test]
    fn given_claude_answers_its_version_when_probed_then_it_is_installed_with_that_version() {
        let probe = probe_claude(&native(), &says(0, "2.1.5 (Claude Code)\n"));

        assert_eq!(
            probe,
            ClaudeProbe {
                installed: true,
                version: Some("2.1.5".to_owned())
            }
        );
    }

    #[test]
    fn given_claude_is_missing_when_probed_then_it_is_not_installed() {
        let missing = probe_claude(&native(), &Answers(Err(LaunchError::NotFound)));
        let in_wsl = probe_claude(&native(), &says(127, ""));

        assert!(!missing.installed);
        assert!(!in_wsl.installed);
    }

    #[test]
    fn given_an_answer_that_is_not_a_version_when_probed_then_it_is_installed_without_version() {
        let probe = probe_claude(&native(), &says(0, "welcome to something else"));

        assert!(probe.installed);
        assert_eq!(probe.version, None);
    }
}
