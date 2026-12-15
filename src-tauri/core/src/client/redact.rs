//! Limpa o texto vindo do `cca` antes de ele chegar à tela, ao detalhe de erro ou a qualquer registro:
//! e-mail completo e segredo (AC-28). É conservador: na dúvida, esconde.

const MAX_LENGTH: usize = 300;
const SECRET_MIN_LENGTH: usize = 32;
const KEY_PREFIX: &str = "sk-";
const KEY_PREFIX_MIN_LENGTH: usize = 12;

/// Caracteres que separam uma palavra da outra, além do espaço.
fn is_separator(character: char) -> bool {
    character.is_whitespace() || "\"'<>()[]{},;=".contains(character)
}

fn looks_like_email(word: &str) -> bool {
    word.split_once('@')
        .is_some_and(|(local, domain)| !local.is_empty() && domain.contains('.'))
}

fn looks_like_secret(word: &str) -> bool {
    let key = word.starts_with(KEY_PREFIX) && word.len() >= KEY_PREFIX_MIN_LENGTH;
    let long_opaque = word.len() >= SECRET_MIN_LENGTH
        && word
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "-_.+/".contains(c));
    key || long_opaque
}

fn replacement(word: &str) -> &str {
    if looks_like_email(word) {
        "[email]"
    } else if looks_like_secret(word) {
        "[redacted]"
    } else {
        word
    }
}

/// Tira NUL (o `wsl.exe` escreve em UTF-16), junta linhas, esconde e-mail e segredo e corta o excesso.
pub fn sanitize(text: &str) -> String {
    sanitize_up_to(text, MAX_LENGTH)
}

/// Como `sanitize`, com outro limite de tamanho: a janela de confirmação mostra o texto inteiro que o `cca`
/// escreveu (até 2000 caracteres), e cortá-lo em 300 faria a pessoa aprovar o que não leu.
pub fn sanitize_up_to(text: &str, limit: usize) -> String {
    let cleaned: String = text
        .chars()
        .filter(|c| *c != '\0' && *c != '\u{feff}')
        .collect();
    let mut output = String::new();
    let mut word = String::new();
    let flush = |word: &mut String, output: &mut String| {
        output.push_str(replacement(word));
        word.clear();
    };
    for character in cleaned.chars() {
        if is_separator(character) {
            flush(&mut word, &mut output);
            output.push(if character.is_whitespace() {
                ' '
            } else {
                character
            });
        } else {
            word.push(character);
        }
    }
    flush(&mut word, &mut output);
    let collapsed = output.split_whitespace().collect::<Vec<_>>().join(" ");
    collapsed.chars().take(limit).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn given_a_full_email_when_sanitized_then_it_is_hidden() {
        assert_eq!(
            sanitize("login failed for a.b@example.com today"),
            "login failed for [email] today"
        );
    }

    #[test]
    fn given_a_masked_email_when_sanitized_then_it_is_still_hidden() {
        assert_eq!(sanitize("account w***@example.com"), "account [email]");
    }

    #[test]
    fn given_an_api_key_or_a_long_opaque_token_when_sanitized_then_it_is_hidden() {
        let opaque = "0123456789abcdef".repeat(3);
        let text = format!("key sk-ant-abc123 and token={opaque}");

        assert_eq!(sanitize(&text), "key [redacted] and token=[redacted]");
    }

    #[test]
    fn given_text_with_nul_bytes_and_line_breaks_when_sanitized_then_it_becomes_one_clean_line() {
        assert_eq!(
            sanitize("\u{feff}e\0r\0r\0o\0r\0\n  second\tline\n"),
            "error second line"
        );
    }

    #[test]
    fn given_a_very_long_message_when_sanitized_then_it_is_cut() {
        assert_eq!(sanitize(&"word ".repeat(200)).chars().count(), MAX_LENGTH);
    }

    #[test]
    fn given_ordinary_words_when_sanitized_then_they_are_kept() {
        assert_eq!(
            sanitize("swap refused: recent write"),
            "swap refused: recent write"
        );
    }
}
