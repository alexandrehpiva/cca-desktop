//! Onde o `cca` roda: na própria máquina (macOS) ou dentro do WSL (Windows).

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CcaEnvironment {
    Native { program: String },
    Wsl { distribution: Option<String> },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Invocation {
    pub program: String,
    pub args: Vec<String>,
}

/// O shell de login põe no PATH o `~/.local/bin` e o Node; os argumentos chegam por `"$@"`, sem interpretação.
const WSL_SCRIPT: &str = "exec cca \"$@\"";
const WSL_CLAUDE_SCRIPT: &str = "exec claude \"$@\"";

/// Os dois programas que o app executa no ambiente da pessoa. Nunca um nome vindo da tela.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Tool {
    Cca,
    Claude,
}

impl CcaEnvironment {
    pub fn invocation(&self, args: &[&str]) -> Invocation {
        self.invocation_of(Tool::Cca, args)
    }

    /// Como executar `tool` no ambiente: o `cca` pelo caminho escolhido, o `claude` pelo `PATH`.
    pub fn invocation_of(&self, tool: Tool, args: &[&str]) -> Invocation {
        let own = args.iter().map(|arg| (*arg).to_owned());
        match self {
            Self::Native { program } => Invocation {
                program: match tool {
                    Tool::Cca => program.clone(),
                    Tool::Claude => "claude".to_owned(),
                },
                args: own.collect(),
            },
            Self::Wsl { distribution } => {
                let selected = distribution
                    .iter()
                    .flat_map(|name| ["--distribution".to_owned(), name.clone()]);
                let (script, name) = match tool {
                    Tool::Cca => (WSL_SCRIPT, "cca"),
                    Tool::Claude => (WSL_CLAUDE_SCRIPT, "claude"),
                };
                let shell = ["--exec", "bash", "-lc", script, name].map(str::to_owned);
                Invocation {
                    program: "wsl.exe".to_owned(),
                    args: selected.chain(shell).chain(own).collect(),
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn given_a_native_environment_when_invoked_then_runs_the_program_with_the_same_arguments() {
        let environment = CcaEnvironment::Native {
            program: "cca".to_owned(),
        };

        let invocation = environment.invocation(&["status", "--json"]);

        assert_eq!(invocation.program, "cca");
        assert_eq!(invocation.args, ["status", "--json"]);
    }

    #[test]
    fn given_the_claude_tool_when_invoked_then_it_runs_claude_by_name_in_both_environments() {
        let native = CcaEnvironment::Native {
            program: "/custom/cca".to_owned(),
        };
        let wsl = CcaEnvironment::Wsl { distribution: None };

        let on_native = native.invocation_of(Tool::Claude, &["--version"]);
        let on_wsl = wsl.invocation_of(Tool::Claude, &["--version"]);

        assert_eq!(on_native.program, "claude");
        assert_eq!(on_native.args, ["--version"]);
        assert_eq!(
            on_wsl.args,
            [
                "--exec",
                "bash",
                "-lc",
                "exec claude \"$@\"",
                "claude",
                "--version"
            ]
        );
    }

    #[test]
    fn given_wsl_when_an_argument_has_shell_syntax_then_it_stays_a_separate_argument() {
        let environment = CcaEnvironment::Wsl {
            distribution: Some("Ubuntu".to_owned()),
        };

        let invocation = environment.invocation(&["swap", "a; rm -rf /"]);

        assert_eq!(invocation.program, "wsl.exe");
        assert_eq!(
            invocation.args,
            [
                "--distribution",
                "Ubuntu",
                "--exec",
                "bash",
                "-lc",
                WSL_SCRIPT,
                "cca",
                "swap",
                "a; rm -rf /"
            ]
        );
    }
}
