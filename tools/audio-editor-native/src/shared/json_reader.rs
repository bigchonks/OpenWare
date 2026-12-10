//! Reading JSON text.

use super::json::Json;

/// Reads one JSON value that fills `text`, apart from white space.
pub fn parse(text: &str) -> Result<Json, String> {
    let mut reader = Reader { text, at: 0 };
    let value = reader.value()?;
    reader.skip_space();
    if reader.at < text.len() {
        return Err(error(reader.at));
    }
    Ok(value)
}

fn error(at: usize) -> String {
    format!("The JSON cannot be read at character {at}.")
}

/// What reads one item of a list.
type Read<'a, T> = fn(&mut Reader<'a>) -> Result<T, String>;

struct Reader<'a> {
    text: &'a str,
    at: usize,
}

impl<'a> Reader<'a> {
    fn peek(&self) -> Option<u8> {
        self.text.as_bytes().get(self.at).copied()
    }

    /// Moves past the bytes that `accept` takes, and gives them.
    fn take(&mut self, accept: impl Fn(u8) -> bool) -> &'a str {
        let (text, start) = (self.text, self.at);
        while self.peek().is_some_and(&accept) {
            self.at += 1;
        }
        &text[start..self.at]
    }

    fn skip_space(&mut self) {
        self.take(|byte| byte.is_ascii_whitespace());
    }

    fn expect(&mut self, byte: u8) -> Result<(), String> {
        self.skip_space();
        if self.peek() != Some(byte) {
            return Err(error(self.at));
        }
        self.at += 1;
        Ok(())
    }

    fn value(&mut self) -> Result<Json, String> {
        self.skip_space();
        let at = self.at;
        match self.peek() {
            Some(b'{') => self.list(*b"{}", Self::member).map(Json::Object),
            Some(b'[') => self.list(*b"[]", Self::value).map(Json::Array),
            Some(b'"') => self.string().map(Json::String),
            _ => match self.take(|byte| byte.is_ascii_alphanumeric() || b"+-.".contains(&byte)) {
                "true" => Ok(Json::Bool(true)),
                "false" => Ok(Json::Bool(false)),
                "null" => Ok(Json::Null),
                number => number.parse().map(Json::Number).map_err(|_| error(at)),
            },
        }
    }

    fn member(&mut self) -> Result<(String, Json), String> {
        let key = self.string()?;
        self.expect(b':')?;
        Ok((key, self.value()?))
    }

    /// Items between the two `brackets`, separated by commas, each read by `item`.
    fn list<T>(&mut self, [open, close]: [u8; 2], item: Read<'a, T>) -> Result<Vec<T>, String> {
        self.expect(open)?;
        let mut items = Vec::new();
        self.skip_space();
        if self.peek() == Some(close) {
            return self.expect(close).map(|()| items);
        }
        loop {
            items.push(item(self)?);
            self.skip_space();
            if self.peek() != Some(b',') {
                return self.expect(close).map(|()| items);
            }
            self.at += 1;
        }
    }

    fn string(&mut self) -> Result<String, String> {
        self.expect(b'"')?;
        let mut text = String::new();
        loop {
            text.push_str(self.take(|byte| byte != b'"' && byte != b'\\'));
            match self.peek() {
                Some(b'"') => break,
                Some(_) => text.push(self.escaped()?),
                None => return Err(error(self.at)),
            }
        }
        self.at += 1;
        Ok(text)
    }

    /// The character that the escape at the reader, such as \n or \u00e9, stands for.
    fn escaped(&mut self) -> Result<char, String> {
        let at = self.at;
        let code = self.text.as_bytes().get(at + 1).copied();
        self.at += if code == Some(b'u') { 6 } else { 2 };
        let character = match code {
            Some(b'n') => Some('\n'),
            Some(b't') => Some('\t'),
            Some(b'r') => Some('\r'),
            Some(b'b') => Some('\u{8}'),
            Some(b'f') => Some('\u{c}'),
            Some(b'u') => self.text.get(at + 2..at + 6).and_then(unicode),
            Some(code @ (b'"' | b'\\' | b'/')) => Some(char::from(code)),
            _ => None,
        };
        character.ok_or_else(|| error(at))
    }
}

/// The character four hexadecimal digits name.
fn unicode(digits: &str) -> Option<char> {
    u32::from_str_radix(digits, 16)
        .ok()
        .and_then(char::from_u32)
}
