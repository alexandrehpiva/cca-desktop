//! Execução do `cca` como processo: um argumento por item, sem shell, com prazo e cancelamento.
//!
//! `ProcessRunner` decide o que executar a partir do ambiente (`transport`); quem de fato lança o
//! processo é um `Launcher`, que nos testes é um comando injetado (o caminho do Windows é provado assim).

use std::io::{BufRead, BufReader, Read, Write};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::thread;
use std::time::{Duration, Instant};

use crate::error::{CcaError, CcaErrorCode};
use crate::transport::{CcaEnvironment, Invocation};

/// Prazo das leituras comuns; medir de novo (`--live`) e fluxos longos pedem prazo próprio.
pub const DEFAULT_TIMEOUT: Duration = Duration::from_secs(15);
const POLL_INTERVAL: Duration = Duration::from_millis(10);
/// Teto do que se guarda de cada saída; o resto é lido e descartado para o processo não travar no pipe.
const OUTPUT_LIMIT: usize = 8 * 1024 * 1024;
/// Exit code do shell para "comando não encontrado".
pub const EXIT_COMMAND_NOT_FOUND: i32 = 127;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CcaOutput {
    pub exit_code: i32,
    pub stdout: String,
    pub stderr: String,
}

/// Pedido de parada: quem chama guarda uma cópia e liga quando a pessoa cancela.
#[derive(Debug, Clone, Default)]
pub struct CancelToken(Arc<AtomicBool>);

impl CancelToken {
    pub fn cancel(&self) {
        self.0.store(true, Ordering::SeqCst);
    }

    pub fn is_cancelled(&self) -> bool {
        self.0.load(Ordering::SeqCst)
    }
}

#[derive(Debug, Clone)]
pub struct RunOptions {
    pub timeout: Duration,
    pub cancel: CancelToken,
}

impl RunOptions {
    pub fn with_timeout(timeout: Duration) -> Self {
        Self {
            timeout,
            cancel: CancelToken::default(),
        }
    }
}

impl Default for RunOptions {
    fn default() -> Self {
        Self::with_timeout(DEFAULT_TIMEOUT)
    }
}

pub trait CcaRunner: Send + Sync {
    /// `args` são os argumentos do `cca`, um por item; nunca uma linha de comando montada.
    fn run(&self, args: &[&str], options: &RunOptions) -> Result<CcaOutput, CcaError>;

    /// Inicia um comando de longa duração que conversa por linhas (modo do app: eventos na saída,
    /// respostas na entrada). Quem não sabe fazer isso recusa; as leituras comuns não dependem dele.
    fn start_session(&self, _args: &[&str]) -> Result<Box<dyn SessionProcess>, CcaError> {
        Err(CcaError::new(CcaErrorCode::EnvironmentUnavailable))
    }
}

/// O que uma espera por linha encontrou.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LineRead {
    Line(String),
    /// Nada chegou dentro do prazo; o processo segue vivo.
    Idle,
    /// A saída acabou: o processo terminou ou fechou a saída.
    Closed,
}

/// Um processo que conversa por linhas: o `cca` no modo do app. Nos testes, um roteiro injetado.
pub trait SessionProcess: Send {
    /// Espera até `wait` por uma linha da saída padrão (sem o fim de linha).
    fn read_line(&mut self, wait: Duration) -> LineRead;
    /// Escreve uma linha na entrada padrão. O chamador monta a linha; nada aqui a interpreta.
    fn write_line(&mut self, line: &str) -> Result<(), LaunchError>;
    /// Fecha a entrada padrão: o processo passa a ver o fim da entrada.
    fn close_input(&mut self);
    /// Encerra o processo à força.
    fn kill(&mut self);
    /// Espera o término por até `wait`; devolve o código de saída se terminou.
    fn wait_exit(&mut self, wait: Duration) -> Option<i32>;
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LaunchError {
    /// O programa a executar não existe.
    NotFound,
    /// Existe, mas não pôde ser iniciado ou acompanhado.
    Unavailable,
    TimedOut,
    Cancelled,
}

/// Lança um processo e devolve o que ele escreveu. Nos testes, um comando injetado.
pub trait Launcher: Send + Sync {
    fn launch(
        &self,
        invocation: &Invocation,
        options: &RunOptions,
    ) -> Result<CcaOutput, LaunchError>;

    /// Inicia o processo sem esperar o fim, para conversar por linhas. Quem não suporta recusa.
    fn start_session(
        &self,
        _invocation: &Invocation,
    ) -> Result<Box<dyn SessionProcess>, LaunchError> {
        Err(LaunchError::Unavailable)
    }
}

pub struct ProcessRunner<L: Launcher> {
    environment: CcaEnvironment,
    launcher: L,
}

impl<L: Launcher> ProcessRunner<L> {
    pub fn new(environment: CcaEnvironment, launcher: L) -> Self {
        Self {
            environment,
            launcher,
        }
    }
}

impl<L: Launcher> ProcessRunner<L> {
    fn error_of(&self, failure: LaunchError) -> CcaError {
        let code = match (failure, &self.environment) {
            (LaunchError::TimedOut, _) => CcaErrorCode::TimedOut,
            (LaunchError::Cancelled, _) => CcaErrorCode::Cancelled,
            (LaunchError::NotFound, CcaEnvironment::Native { .. }) => CcaErrorCode::NotInstalled,
            (LaunchError::NotFound, CcaEnvironment::Wsl { .. }) | (LaunchError::Unavailable, _) => {
                CcaErrorCode::EnvironmentUnavailable
            }
        };
        CcaError::new(code)
    }
}

impl<L: Launcher> CcaRunner for ProcessRunner<L> {
    fn run(&self, args: &[&str], options: &RunOptions) -> Result<CcaOutput, CcaError> {
        let invocation = self.environment.invocation(args);
        self.launcher
            .launch(&invocation, options)
            .map_err(|failure| self.error_of(failure))
    }

    fn start_session(&self, args: &[&str]) -> Result<Box<dyn SessionProcess>, CcaError> {
        let invocation = self.environment.invocation(args);
        self.launcher
            .start_session(&invocation)
            .map_err(|failure| self.error_of(failure))
    }
}

/// Lança o processo de verdade, sem shell. `path` (quando houver) vira o `PATH` do processo: um app
/// aberto pelo sistema não herda o do terminal, e o `cca` precisa achar o Node e o `claude`.
#[derive(Debug, Clone, Default)]
pub struct SystemLauncher {
    pub path: Option<String>,
}

impl SystemLauncher {
    fn command(&self, invocation: &Invocation, stdin: Stdio) -> Command {
        let mut command = Command::new(&invocation.program);
        command
            .args(&invocation.args)
            .stdin(stdin)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        if let Some(path) = &self.path {
            command.env("PATH", path);
        }
        hide_console_window(&mut command);
        command
    }
}

impl Launcher for SystemLauncher {
    fn start_session(
        &self,
        invocation: &Invocation,
    ) -> Result<Box<dyn SessionProcess>, LaunchError> {
        let mut child = self
            .command(invocation, Stdio::piped())
            .spawn()
            .map_err(|error| match error.kind() {
                std::io::ErrorKind::NotFound => LaunchError::NotFound,
                _ => LaunchError::Unavailable,
            })?;
        let (sender, lines) = mpsc::channel();
        if let Some(stdout) = child.stdout.take() {
            thread::spawn(move || forward_lines(stdout, &sender));
        }
        // O que o processo escreve no erro é lido e descartado, para ele nunca travar no pipe.
        if let Some(stderr) = child.stderr.take() {
            thread::spawn(move || drain(stderr));
        }
        let stdin = child.stdin.take();
        Ok(Box::new(SystemSession {
            child,
            stdin,
            lines,
        }))
    }

    fn launch(
        &self,
        invocation: &Invocation,
        options: &RunOptions,
    ) -> Result<CcaOutput, LaunchError> {
        let mut command = self.command(invocation, Stdio::null());

        let mut child = command.spawn().map_err(|error| match error.kind() {
            std::io::ErrorKind::NotFound => LaunchError::NotFound,
            _ => LaunchError::Unavailable,
        })?;
        let stdout = child.stdout.take().map(spawn_reader);
        let stderr = child.stderr.take().map(spawn_reader);

        let deadline = Instant::now() + options.timeout;
        let status = loop {
            match child.try_wait() {
                Ok(Some(status)) => break status,
                Ok(None) => {}
                Err(_) => return Err(abort(&mut child, LaunchError::Unavailable)),
            }
            if options.cancel.is_cancelled() {
                return Err(abort(&mut child, LaunchError::Cancelled));
            }
            if Instant::now() >= deadline {
                return Err(abort(&mut child, LaunchError::TimedOut));
            }
            thread::sleep(POLL_INTERVAL);
        };

        Ok(CcaOutput {
            exit_code: status.code().unwrap_or(-1),
            stdout: collect(stdout),
            stderr: collect(stderr),
        })
    }
}

/// Teto de uma linha de evento. Uma linha maior que isso não é um evento do `cca`: é descartada.
const LINE_LIMIT: usize = 64 * 1024;

/// Lê a saída linha a linha e entrega cada uma ao canal, até o fim da saída.
fn forward_lines<R: Read>(source: R, sender: &Sender<String>) {
    let mut reader = BufReader::new(source);
    loop {
        let mut line = Vec::new();
        let read = (&mut reader)
            .take(LINE_LIMIT as u64)
            .read_until(b'\n', &mut line);
        match read {
            Ok(0) | Err(_) => break,
            Ok(_) => {}
        }
        if line.last() != Some(&b'\n') && line.len() >= LINE_LIMIT {
            // Linha longa demais: joga fora o resto dela.
            let mut rest = Vec::new();
            let _ = reader.read_until(b'\n', &mut rest);
            continue;
        }
        while matches!(line.last(), Some(b'\n' | b'\r')) {
            line.pop();
        }
        if sender
            .send(String::from_utf8_lossy(&line).into_owned())
            .is_err()
        {
            break;
        }
    }
}

fn drain<R: Read>(mut source: R) {
    let mut chunk = [0_u8; 4096];
    while matches!(source.read(&mut chunk), Ok(read) if read > 0) {}
}

/// O `cca` de verdade no modo do app: linhas na saída, respostas na entrada.
struct SystemSession {
    child: Child,
    stdin: Option<ChildStdin>,
    lines: Receiver<String>,
}

impl SessionProcess for SystemSession {
    fn read_line(&mut self, wait: Duration) -> LineRead {
        match self.lines.recv_timeout(wait) {
            Ok(line) => LineRead::Line(line),
            Err(RecvTimeoutError::Timeout) => LineRead::Idle,
            Err(RecvTimeoutError::Disconnected) => LineRead::Closed,
        }
    }

    fn write_line(&mut self, line: &str) -> Result<(), LaunchError> {
        let stdin = self.stdin.as_mut().ok_or(LaunchError::Unavailable)?;
        stdin
            .write_all(line.as_bytes())
            .and_then(|()| stdin.write_all(b"\n"))
            .and_then(|()| stdin.flush())
            .map_err(|_| LaunchError::Unavailable)
    }

    fn close_input(&mut self) {
        self.stdin = None;
    }

    fn kill(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }

    fn wait_exit(&mut self, wait: Duration) -> Option<i32> {
        let deadline = Instant::now() + wait;
        loop {
            match self.child.try_wait() {
                Ok(Some(status)) => return Some(status.code().unwrap_or(-1)),
                Ok(None) => {}
                Err(_) => return None,
            }
            if Instant::now() >= deadline {
                return None;
            }
            thread::sleep(POLL_INTERVAL);
        }
    }
}

impl Drop for SystemSession {
    fn drop(&mut self) {
        // Um processo que ficou para trás nunca continua esperando uma resposta que não virá.
        self.stdin = None;
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// No Windows, não abre uma janela de console por comando.
#[cfg(windows)]
fn hide_console_window(command: &mut Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    command.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
fn hide_console_window(_command: &mut Command) {}

fn abort(child: &mut std::process::Child, reason: LaunchError) -> LaunchError {
    // Se já tinha terminado, não há o que matar; o motivo da interrupção é o que importa.
    let _ = child.kill();
    let _ = child.wait();
    reason
}

fn spawn_reader<R: Read + Send + 'static>(mut source: R) -> thread::JoinHandle<Vec<u8>> {
    thread::spawn(move || {
        let mut kept = Vec::new();
        let mut chunk = [0_u8; 8192];
        while let Ok(read) = source.read(&mut chunk) {
            if read == 0 {
                break;
            }
            let room = OUTPUT_LIMIT.saturating_sub(kept.len());
            kept.extend_from_slice(&chunk[..read.min(room)]);
        }
        kept
    })
}

fn collect(reader: Option<thread::JoinHandle<Vec<u8>>>) -> String {
    let bytes = reader
        .and_then(|handle| handle.join().ok())
        .unwrap_or_default();
    String::from_utf8_lossy(&bytes).into_owned()
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use super::*;

    /// Comando injetado: registra o que seria executado e devolve a resposta combinada.
    struct FakeLauncher {
        seen: Mutex<Vec<Invocation>>,
        answer: Result<CcaOutput, LaunchError>,
    }

    impl FakeLauncher {
        fn answering(answer: Result<CcaOutput, LaunchError>) -> Self {
            Self {
                seen: Mutex::new(Vec::new()),
                answer,
            }
        }
    }

    impl Launcher for &FakeLauncher {
        fn launch(
            &self,
            invocation: &Invocation,
            _options: &RunOptions,
        ) -> Result<CcaOutput, LaunchError> {
            self.seen
                .lock()
                .expect("not poisoned")
                .push(invocation.clone());
            self.answer.clone()
        }
    }

    fn ok(stdout: &str) -> Result<CcaOutput, LaunchError> {
        Ok(CcaOutput {
            exit_code: 0,
            stdout: stdout.to_owned(),
            stderr: String::new(),
        })
    }

    fn wsl(distribution: Option<&str>) -> CcaEnvironment {
        CcaEnvironment::Wsl {
            distribution: distribution.map(str::to_owned),
        }
    }

    #[test]
    fn given_the_windows_environment_when_running_then_the_injected_launcher_gets_wsl_exe_with_separate_arguments()
     {
        let launcher = FakeLauncher::answering(ok("{}"));
        let runner = ProcessRunner::new(wsl(Some("Ubuntu-24.04")), &launcher);

        let output = runner
            .run(&["status", "--json"], &RunOptions::default())
            .expect("launcher answers");

        assert_eq!(output.stdout, "{}");
        let seen = launcher.seen.lock().expect("not poisoned");
        assert_eq!(seen[0].program, "wsl.exe");
        assert_eq!(
            seen[0].args,
            [
                "--distribution",
                "Ubuntu-24.04",
                "--exec",
                "bash",
                "-lc",
                "exec cca \"$@\"",
                "cca",
                "status",
                "--json"
            ]
        );
    }

    #[test]
    fn given_wsl_without_a_chosen_distribution_when_running_then_wsl_uses_its_default() {
        let launcher = FakeLauncher::answering(ok("{}"));
        let runner = ProcessRunner::new(wsl(None), &launcher);

        runner
            .run(&["status"], &RunOptions::default())
            .expect("launcher answers");

        let seen = launcher.seen.lock().expect("not poisoned");
        assert_eq!(seen[0].args[0], "--exec");
    }

    #[test]
    fn given_wsl_exe_is_missing_when_running_then_reports_the_environment_unavailable() {
        let launcher = FakeLauncher::answering(Err(LaunchError::NotFound));
        let runner = ProcessRunner::new(wsl(None), &launcher);

        let error = runner.run(&["status"], &RunOptions::default());

        assert_eq!(
            error.map_err(|e| e.code),
            Err(CcaErrorCode::EnvironmentUnavailable)
        );
    }

    #[test]
    fn given_a_missing_native_program_when_running_then_reports_cca_not_installed() {
        let launcher = FakeLauncher::answering(Err(LaunchError::NotFound));
        let runner = ProcessRunner::new(
            CcaEnvironment::Native {
                program: "cca".to_owned(),
            },
            &launcher,
        );

        let error = runner.run(&["status"], &RunOptions::default());

        assert_eq!(error.map_err(|e| e.code), Err(CcaErrorCode::NotInstalled));
    }

    #[test]
    fn given_the_launcher_hits_the_deadline_or_is_cancelled_when_running_then_each_has_its_own_code()
     {
        let timed_out = FakeLauncher::answering(Err(LaunchError::TimedOut));
        let cancelled = FakeLauncher::answering(Err(LaunchError::Cancelled));
        let native = || CcaEnvironment::Native {
            program: "cca".to_owned(),
        };

        let first = ProcessRunner::new(native(), &timed_out).run(&["x"], &RunOptions::default());
        let second = ProcessRunner::new(native(), &cancelled).run(&["x"], &RunOptions::default());

        assert_eq!(first.map_err(|e| e.code), Err(CcaErrorCode::TimedOut));
        assert_eq!(second.map_err(|e| e.code), Err(CcaErrorCode::Cancelled));
    }

    #[cfg(unix)]
    mod real_processes {
        use super::*;

        fn runner(program: &str) -> ProcessRunner<SystemLauncher> {
            ProcessRunner::new(
                CcaEnvironment::Native {
                    program: program.to_owned(),
                },
                SystemLauncher::default(),
            )
        }

        #[test]
        fn given_a_program_when_run_then_arguments_are_not_interpreted_by_a_shell() {
            let output = runner("echo")
                .run(
                    &["a; touch /nonexistent/x", "$HOME", "*"],
                    &RunOptions::default(),
                )
                .expect("echo exists");

            assert_eq!(output.exit_code, 0);
            assert_eq!(output.stdout, "a; touch /nonexistent/x $HOME *\n");
        }

        #[test]
        fn given_a_failing_program_when_run_then_the_exit_code_and_stderr_are_returned() {
            let output = runner("ls")
                .run(&["/path/that/does/not/exist"], &RunOptions::default())
                .expect("ls exists");

            assert_ne!(output.exit_code, 0);
            assert!(!output.stderr.is_empty());
        }

        #[test]
        fn given_a_program_that_does_not_exist_when_run_then_reports_cca_not_installed() {
            let error = runner("definitely-not-a-cca-binary").run(&[], &RunOptions::default());

            assert_eq!(error.map_err(|e| e.code), Err(CcaErrorCode::NotInstalled));
        }

        #[test]
        fn given_a_program_slower_than_the_deadline_when_run_then_it_is_stopped_with_timed_out() {
            let started = Instant::now();

            let error = runner("sleep").run(
                &["30"],
                &RunOptions::with_timeout(Duration::from_millis(100)),
            );

            assert_eq!(error.map_err(|e| e.code), Err(CcaErrorCode::TimedOut));
            assert!(started.elapsed() < Duration::from_secs(5));
        }

        #[test]
        fn given_a_running_program_when_cancelled_then_it_is_stopped_with_cancelled() {
            let options = RunOptions::with_timeout(Duration::from_secs(30));
            let cancel = options.cancel.clone();
            let canceller = thread::spawn(move || {
                thread::sleep(Duration::from_millis(100));
                cancel.cancel();
            });

            let error = runner("sleep").run(&["30"], &options);

            canceller.join().expect("thread finishes");
            assert_eq!(error.map_err(|e| e.code), Err(CcaErrorCode::Cancelled));
        }

        fn shell(script: &str) -> Box<dyn SessionProcess> {
            let invocation = Invocation {
                program: "/bin/sh".to_owned(),
                args: vec!["-c".to_owned(), script.to_owned()],
            };
            SystemLauncher::default()
                .start_session(&invocation)
                .expect("sh exists")
        }

        const WAIT: Duration = Duration::from_secs(5);

        #[test]
        fn given_a_session_when_lines_are_exchanged_then_each_side_sees_the_lines_of_the_other() {
            let mut process = shell("echo first; read answer; echo \"got:$answer\"");

            assert_eq!(process.read_line(WAIT), LineRead::Line("first".to_owned()));
            process.write_line("ping").expect("open");
            assert_eq!(
                process.read_line(WAIT),
                LineRead::Line("got:ping".to_owned())
            );
            assert_eq!(process.read_line(WAIT), LineRead::Closed);
            assert_eq!(process.wait_exit(WAIT), Some(0));
        }

        #[test]
        fn given_a_silent_session_when_waiting_for_a_line_then_it_is_idle_until_the_deadline() {
            let mut process = shell("sleep 30");

            let read = process.read_line(Duration::from_millis(50));

            assert_eq!(read, LineRead::Idle);
            process.kill();
            assert!(process.wait_exit(WAIT).is_some());
        }

        #[test]
        fn given_a_session_when_the_input_is_closed_then_the_process_sees_the_end_of_input() {
            let mut process = shell("read answer; echo \"end:$?\"");

            process.close_input();

            assert_eq!(process.read_line(WAIT), LineRead::Line("end:1".to_owned()));
        }

        #[test]
        fn given_a_line_longer_than_the_limit_when_read_then_it_is_dropped_and_the_next_one_arrives()
         {
            let mut process = shell("head -c 100000 /dev/zero | tr '\\0' 'a'; echo; echo next");

            assert_eq!(process.read_line(WAIT), LineRead::Line("next".to_owned()));
        }

        #[test]
        fn given_a_session_that_does_not_exist_when_started_then_it_is_not_found() {
            let invocation = Invocation {
                program: "definitely-not-a-cca-binary".to_owned(),
                args: Vec::new(),
            };

            let started = SystemLauncher::default().start_session(&invocation);

            assert_eq!(started.err(), Some(LaunchError::NotFound));
        }

        #[test]
        fn given_a_program_with_a_custom_path_when_run_then_the_process_receives_that_path() {
            let launcher = SystemLauncher {
                path: Some("/custom/bin:/usr/bin".to_owned()),
            };
            let invocation = Invocation {
                program: "/usr/bin/env".to_owned(),
                args: Vec::new(),
            };

            let output = launcher
                .launch(&invocation, &RunOptions::default())
                .expect("env exists");

            assert!(output.stdout.contains("PATH=/custom/bin:/usr/bin\n"));
        }
    }
}
