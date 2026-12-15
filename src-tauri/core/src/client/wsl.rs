//! Distribuições do WSL (AC-29): a pessoa escolhe em qual delas o `cca` está.

use crate::runner::{LaunchError, Launcher, RunOptions};
use crate::transport::Invocation;

/// Distribuições que o Docker Desktop cria; não são para rodar o `cca`.
const NOT_USABLE: [&str; 2] = ["docker-desktop", "docker-desktop-data"];

/// O `wsl.exe` escreve a lista em UTF-16; aqui ela já chegou como texto, com NUL entre as letras.
pub fn parse_distributions(listing: &str) -> Vec<String> {
    listing
        .chars()
        .filter(|c| *c != '\0' && *c != '\u{feff}')
        .collect::<String>()
        .lines()
        .map(str::trim)
        .filter(|name| !name.is_empty() && !NOT_USABLE.contains(name))
        .map(str::to_owned)
        .collect()
}

/// Lista as distribuições instaladas. Sem `wsl.exe` (ou sem WSL), devolve o erro do lançamento.
pub fn list_distributions(
    launcher: &impl Launcher,
    options: &RunOptions,
) -> Result<Vec<String>, LaunchError> {
    let invocation = Invocation {
        program: "wsl.exe".to_owned(),
        args: vec!["--list".to_owned(), "--quiet".to_owned()],
    };
    let output = launcher.launch(&invocation, options)?;
    if output.exit_code != 0 {
        return Err(LaunchError::Unavailable);
    }
    Ok(parse_distributions(&output.stdout))
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use super::*;
    use crate::runner::CcaOutput;

    struct Fake {
        seen: Mutex<Vec<Invocation>>,
        answer: Result<CcaOutput, LaunchError>,
    }

    impl Launcher for Fake {
        fn launch(
            &self,
            invocation: &Invocation,
            _: &RunOptions,
        ) -> Result<CcaOutput, LaunchError> {
            self.seen
                .lock()
                .expect("not poisoned")
                .push(invocation.clone());
            self.answer.clone()
        }
    }

    fn answer(exit_code: i32, stdout: &str) -> Fake {
        Fake {
            seen: Mutex::new(Vec::new()),
            answer: Ok(CcaOutput {
                exit_code,
                stdout: stdout.to_owned(),
                stderr: String::new(),
            }),
        }
    }

    #[test]
    fn given_a_utf16_listing_when_parsed_then_names_are_clean_and_docker_ones_are_dropped() {
        let listing = "\u{feff}U\0b\0u\0n\0t\0u\0\r\n\0d\0o\0c\0k\0e\0r\0-\0d\0e\0s\0k\0t\0o\0p\0\r\n\0D\0e\0b\0i\0a\0n\0\r\n";

        assert_eq!(parse_distributions(listing), ["Ubuntu", "Debian"]);
    }

    #[test]
    fn given_wsl_when_listing_then_the_launcher_gets_wsl_exe_list_quiet() {
        let fake = answer(0, "Ubuntu\r\n");

        let names = list_distributions(&fake, &RunOptions::default()).expect("fake answers");

        assert_eq!(names, ["Ubuntu"]);
        let seen = fake.seen.lock().expect("not poisoned");
        assert_eq!(seen[0].program, "wsl.exe");
        assert_eq!(seen[0].args, ["--list", "--quiet"]);
    }

    #[test]
    fn given_wsl_reports_failure_when_listing_then_it_is_unavailable() {
        let fake = answer(1, "");

        assert_eq!(
            list_distributions(&fake, &RunOptions::default()),
            Err(LaunchError::Unavailable)
        );
    }
}
