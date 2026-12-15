//! O endereço de login que o `cca` informa: só é aberto no navegador se for um https de verdade.

use url::Url;

use crate::transport::Invocation;

const MAX_URL_LENGTH: usize = 4096;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LoginUrl {
    pub url: String,
    pub host: String,
}

/// Aceita só `https://` com nome de servidor, sem usuário nem senha embutidos, sem caracteres de controle.
pub fn validate_login_url(raw: &str) -> Option<LoginUrl> {
    if raw.is_empty()
        || raw.len() > MAX_URL_LENGTH
        || raw.chars().any(|c| c.is_control() || c == ' ')
    {
        return None;
    }
    // `https:///x` o analisador lê como servidor `x`; aqui o servidor tem de estar escrito.
    let after_scheme = raw
        .get(..8)
        .filter(|scheme| scheme.eq_ignore_ascii_case("https://"))
        .and_then(|_| raw.get(8..))?;
    if after_scheme.starts_with(['/', '?', '#', '\\']) {
        return None;
    }
    let parsed = Url::parse(raw).ok()?;
    let host = parsed.host_str()?;
    let valid = parsed.scheme() == "https"
        && parsed.username().is_empty()
        && parsed.password().is_none()
        && !host.is_empty();
    valid.then(|| LoginUrl {
        url: parsed.as_str().to_owned(),
        host: host.to_owned(),
    })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OpenerPlatform {
    MacOs,
    Windows,
    Linux,
}

impl OpenerPlatform {
    pub const fn current() -> Self {
        if cfg!(target_os = "macos") {
            Self::MacOs
        } else if cfg!(windows) {
            Self::Windows
        } else {
            Self::Linux
        }
    }
}

/// O programa do sistema que abre o endereço no navegador padrão, sem shell: o endereço é um argumento só.
pub fn opener_invocation(platform: OpenerPlatform, url: &LoginUrl) -> Invocation {
    let (program, args): (&str, Vec<String>) = match platform {
        OpenerPlatform::MacOs => ("open", vec![url.url.clone()]),
        OpenerPlatform::Windows => (
            "rundll32",
            vec!["url.dll,FileProtocolHandler".to_owned(), url.url.clone()],
        ),
        OpenerPlatform::Linux => ("xdg-open", vec![url.url.clone()]),
    };
    Invocation {
        program: program.to_owned(),
        args,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn given_an_https_login_address_when_validated_then_it_is_accepted_with_its_host() {
        let valid = validate_login_url("https://login.example.com/oauth/authorize?state=abc&x=1")
            .expect("valid");

        assert_eq!(valid.host, "login.example.com");
        assert!(valid.url.starts_with("https://login.example.com/"));
    }

    #[test]
    fn given_addresses_that_are_not_plain_https_when_validated_then_they_are_refused() {
        for raw in [
            "http://login.example.com/",
            "file:///etc/passwd",
            "javascript:alert(1)",
            "ftp://example.com/",
            "https://user:pass@example.com/",
            "https://",
            "https:///path",
            "example.com/login",
            "https://example.com/a b",
            "https://example.com/\n",
            "",
        ] {
            assert_eq!(validate_login_url(raw), None, "{raw:?}");
        }
    }

    #[test]
    fn given_an_absurdly_long_address_when_validated_then_it_is_refused() {
        let raw = format!("https://example.com/{}", "a".repeat(5000));

        assert_eq!(validate_login_url(&raw), None);
    }

    #[test]
    fn given_each_system_when_building_the_opener_then_the_address_is_a_single_argument() {
        let url = validate_login_url("https://login.example.com/a?b=c&d=e").expect("valid");

        let mac = opener_invocation(OpenerPlatform::MacOs, &url);
        let windows = opener_invocation(OpenerPlatform::Windows, &url);

        assert_eq!(mac.program, "open");
        assert_eq!(mac.args, [url.url.as_str()]);
        assert_eq!(windows.program, "rundll32");
        assert_eq!(
            windows.args,
            ["url.dll,FileProtocolHandler", url.url.as_str()]
        );
    }
}
