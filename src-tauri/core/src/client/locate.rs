//! Onde está o `cca` no macOS. Um app aberto pelo Finder ou pelo login não herda o `PATH` do terminal,
//! então além dele se olha nos lugares comuns de instalação; o mesmo vale para o `PATH` do processo
//! (o `cca` precisa achar o Node e o `claude`).

use std::env;
use std::ffi::{OsStr, OsString};
use std::path::{Path, PathBuf};

const PROGRAM: &str = "cca";

/// Pastas de instalação comuns, além do `PATH`. Relativas à casa quando começam com `~/`.
const COMMON_DIRS: [&str; 6] = [
    "~/.local/bin",
    "/opt/homebrew/bin",
    "/usr/local/bin",
    "~/.npm-global/bin",
    "~/.volta/bin",
    "~/.bun/bin",
];

fn expand(dir: &str, home: Option<&Path>) -> Option<PathBuf> {
    match dir.strip_prefix("~/") {
        Some(rest) => home.map(|home| home.join(rest)),
        None => Some(PathBuf::from(dir)),
    }
}

fn search_dirs(path_var: Option<&OsStr>, home: Option<&Path>) -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = path_var
        .map(env::split_paths)
        .into_iter()
        .flatten()
        .collect();
    dirs.extend(COMMON_DIRS.iter().filter_map(|dir| expand(dir, home)));
    let mut seen = Vec::new();
    dirs.retain(|dir| {
        let fresh = !dir.as_os_str().is_empty() && !seen.contains(dir);
        if fresh {
            seen.push(dir.clone());
        }
        fresh
    });
    dirs
}

/// Primeiro `cca` que `is_executable` aceita, na ordem: `PATH` e depois os lugares comuns.
pub fn locate_cca(
    path_var: Option<&OsStr>,
    home: Option<&Path>,
    is_executable: impl Fn(&Path) -> bool,
) -> Option<PathBuf> {
    search_dirs(path_var, home)
        .into_iter()
        .map(|dir| dir.join(PROGRAM))
        .find(|candidate| is_executable(candidate))
}

/// `PATH` para o processo do `cca`: o do app mais os lugares comuns, sem repetir.
pub fn process_path(path_var: Option<&OsStr>, home: Option<&Path>) -> Option<OsString> {
    env::join_paths(search_dirs(path_var, home)).ok()
}

pub fn is_executable_file(path: &Path) -> bool {
    let Ok(metadata) = path.metadata() else {
        return false;
    };
    if !metadata.is_file() {
        return false;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        metadata.permissions().mode() & 0o111 != 0
    }
    #[cfg(not(unix))]
    {
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn only(files: &'static [&'static str]) -> impl Fn(&Path) -> bool {
        move |path| files.iter().any(|file| Path::new(file) == path)
    }

    #[test]
    fn given_cca_on_the_path_when_located_then_the_path_wins() {
        let found = locate_cca(
            Some(OsStr::new("/first:/second")),
            Some(Path::new("/home/user")),
            only(&["/second/cca", "/home/user/.local/bin/cca"]),
        );

        assert_eq!(found, Some(PathBuf::from("/second/cca")));
    }

    #[test]
    fn given_an_app_without_the_terminal_path_when_located_then_a_common_folder_is_searched() {
        let found = locate_cca(
            Some(OsStr::new("/usr/bin:/bin")),
            Some(Path::new("/home/user")),
            only(&["/home/user/.local/bin/cca"]),
        );

        assert_eq!(found, Some(PathBuf::from("/home/user/.local/bin/cca")));
    }

    #[test]
    fn given_no_cca_anywhere_when_located_then_nothing_is_found() {
        assert_eq!(locate_cca(None, None, |_| false), None);
    }

    #[test]
    fn given_the_app_path_when_building_the_process_path_then_common_folders_are_added_once() {
        let path = process_path(
            Some(OsStr::new("/usr/bin:/opt/homebrew/bin")),
            Some(Path::new("/home/user")),
        )
        .expect("joinable");
        let entries: Vec<PathBuf> = env::split_paths(&path).collect();

        assert_eq!(entries[0], PathBuf::from("/usr/bin"));
        assert!(entries.contains(&PathBuf::from("/home/user/.local/bin")));
        assert_eq!(
            entries
                .iter()
                .filter(|entry| entry.as_path() == Path::new("/opt/homebrew/bin"))
                .count(),
            1
        );
    }

    #[test]
    fn given_no_home_when_searching_then_only_absolute_common_folders_are_used() {
        let path = process_path(None, None).expect("joinable");

        assert!(env::split_paths(&path).all(|entry| entry.is_absolute()));
    }
}
