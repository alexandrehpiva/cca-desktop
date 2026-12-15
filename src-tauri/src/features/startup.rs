//! "Abrir ao iniciar o computador": liga e desliga o registro no sistema (AC-05).
//!
//! O registro em si é do plugin de início automático (LaunchAgent no macOS, chave `Run` no Windows).
//! Aqui fica a regra: o valor devolvido à tela é o que o sistema confirmou depois do pedido, e quem
//! sobe pelo registro leva um argumento que faz o app abrir só no ícone.

use tauri::AppHandle;
use tauri_plugin_autostart::{AutoLaunchManager, ManagerExt};

/// Argumento gravado no registro; quando presente, o app sobe sem abrir a janela.
pub const HIDDEN_ARG: &str = "--hidden";

/// Texto do erro que a tela recebe; a tela só precisa saber que não deu.
pub const UNAVAILABLE: &str = "startup-unavailable";

pub fn launched_hidden(args: impl IntoIterator<Item = String>) -> bool {
    args.into_iter().any(|arg| arg == HIDDEN_ARG)
}

/// Porta do registro de início automático do sistema.
pub trait LoginItem {
    fn is_enabled(&self) -> Result<bool, String>;
    fn enable(&self) -> Result<(), String>;
    fn disable(&self) -> Result<(), String>;
}

impl LoginItem for AutoLaunchManager {
    fn is_enabled(&self) -> Result<bool, String> {
        Self::is_enabled(self).map_err(|failure| failure.to_string())
    }
    fn enable(&self) -> Result<(), String> {
        Self::enable(self).map_err(|failure| failure.to_string())
    }
    fn disable(&self) -> Result<(), String> {
        Self::disable(self).map_err(|failure| failure.to_string())
    }
}

/// Faz o registro ficar como pedido e devolve o que o sistema diz depois. Pedir o que já está
/// valendo não escreve nada. Se o sistema não confirma, é falha: a tela não mostra um estado falso.
pub fn apply(item: &impl LoginItem, wanted: bool) -> Result<bool, &'static str> {
    let current = item.is_enabled().map_err(|_| UNAVAILABLE)?;
    if current != wanted {
        let change = if wanted {
            item.enable()
        } else {
            item.disable()
        };
        change.map_err(|_| UNAVAILABLE)?;
    }
    match item.is_enabled() {
        Ok(confirmed) if confirmed == wanted => Ok(confirmed),
        _ => Err(UNAVAILABLE),
    }
}

#[tauri::command]
pub fn startup_status(app: AppHandle) -> Result<bool, &'static str> {
    LoginItem::is_enabled(&*app.autolaunch()).map_err(|_| UNAVAILABLE)
}

#[tauri::command]
pub fn startup_set(app: AppHandle, enabled: bool) -> Result<bool, &'static str> {
    apply(&*app.autolaunch(), enabled)
}

#[cfg(test)]
mod tests {
    use std::cell::{Cell, RefCell};

    use super::*;

    /// Registro em memória: guarda o estado e anota cada escrita.
    #[derive(Default)]
    struct MemoryItem {
        enabled: Cell<bool>,
        writes: RefCell<Vec<&'static str>>,
        refuse_writes: bool,
    }

    impl LoginItem for MemoryItem {
        fn is_enabled(&self) -> Result<bool, String> {
            Ok(self.enabled.get())
        }
        fn enable(&self) -> Result<(), String> {
            self.writes.borrow_mut().push("enable");
            if self.refuse_writes {
                return Ok(());
            }
            self.enabled.set(true);
            Ok(())
        }
        fn disable(&self) -> Result<(), String> {
            self.writes.borrow_mut().push("disable");
            if self.refuse_writes {
                return Ok(());
            }
            self.enabled.set(false);
            Ok(())
        }
    }

    #[test]
    fn given_it_is_off_when_turned_on_then_it_registers_and_reports_on() {
        let item = MemoryItem::default();

        assert_eq!(apply(&item, true), Ok(true));
        assert_eq!(*item.writes.borrow(), vec!["enable"]);
    }

    #[test]
    fn given_it_is_on_when_turned_off_then_the_registration_is_removed() {
        let item = MemoryItem::default();
        item.enabled.set(true);

        assert_eq!(apply(&item, false), Ok(false));
        assert_eq!(*item.writes.borrow(), vec!["disable"]);
        assert!(!item.enabled.get());
    }

    #[test]
    fn given_it_already_is_as_asked_when_applied_then_nothing_is_written() {
        let item = MemoryItem::default();

        assert_eq!(apply(&item, false), Ok(false));
        assert!(item.writes.borrow().is_empty());
    }

    #[test]
    fn given_the_system_ignores_the_write_when_applied_then_it_fails_instead_of_claiming_success() {
        let item = MemoryItem {
            refuse_writes: true,
            ..MemoryItem::default()
        };

        assert_eq!(apply(&item, true), Err(UNAVAILABLE));
    }

    #[test]
    fn given_the_registry_arguments_when_the_app_starts_then_the_hidden_flag_is_recognized() {
        let with_flag = ["app".to_owned(), HIDDEN_ARG.to_owned()];
        let without = ["app".to_owned()];

        assert!(launched_hidden(with_flag));
        assert!(!launched_hidden(without));
    }
}
