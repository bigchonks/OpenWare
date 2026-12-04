//! The window's session on the website. The page in the window is the program's own, so it has
//! no cookies of the website: the program keeps what the account service sets, for each channel's
//! site apart, and sends it with every account request it passes on. The page never sees it.

use std::collections::BTreeMap;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use serde_json::Value;

#[derive(Debug, Default, PartialEq, Eq)]
pub struct Jar {
    file: Option<PathBuf>,
    cookies: BTreeMap<String, String>,
}

/// The file that keeps the session for the site of `channel`.
pub fn file(folder: &Path, channel: &str) -> PathBuf {
    folder.join(format!("session-{channel}.json"))
}

fn is_name(text: &str) -> bool {
    let plain = |c: char| c.is_ascii_alphanumeric() || "-_.".contains(c);
    !text.is_empty() && text.len() <= 256 && text.chars().all(plain)
}

fn is_value(text: &str) -> bool {
    let plain = |c: char| c.is_ascii_graphic() && !";,\"\\".contains(c);
    text.len() <= 4096 && text.chars().all(plain)
}

/// Writes `text` to `path`, readable by this user alone where the system has such a setting.
fn write_private(path: &Path, text: &str) -> io::Result<()> {
    let mut options = std::fs::File::options();
    options.create(true).truncate(true).write(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    options.open(path)?.write_all(text.as_bytes())
}

impl Jar {
    /// What `file` keeps. A file that is missing or cannot be read is an empty session.
    pub fn load(file: PathBuf) -> Self {
        let kept = std::fs::read_to_string(&file).ok();
        let kept: Option<Value> = kept.and_then(|text| serde_json::from_str(&text).ok());
        let pairs = kept
            .as_ref()
            .and_then(Value::as_object)
            .into_iter()
            .flatten();
        let cookies = pairs
            .filter_map(|(name, value)| Some((name.clone(), value.as_str()?.to_owned())))
            .filter(|(name, value)| is_name(name) && is_value(value) && !value.is_empty())
            .collect();
        Self {
            file: Some(file),
            cookies,
        }
    }

    /// The Cookie header of a request to the site, when there is anything to send.
    pub fn header(&self) -> Option<String> {
        let pairs: Vec<String> = self
            .cookies
            .iter()
            .map(|(n, v)| format!("{n}={v}"))
            .collect();
        (!pairs.is_empty()).then(|| pairs.join("; "))
    }

    /// Takes one Set-Cookie header of an answer. An empty value or a `Max-Age` of zero removes
    /// the cookie. True when the session changed.
    pub fn take(&mut self, set: &str) -> bool {
        let mut parts = set.split(';');
        let Some((name, value)) = parts.next().and_then(|pair| pair.split_once('=')) else {
            return false;
        };
        let (name, value) = (name.trim(), value.trim());
        if !is_name(name) || !is_value(value) {
            return false;
        }
        let ended = parts.any(|part| {
            let (key, age) = part.split_once('=').unwrap_or((part, ""));
            let gone = age.trim().parse::<i64>().is_ok_and(|age| age <= 0);
            key.trim().eq_ignore_ascii_case("max-age") && gone
        });
        if ended || value.is_empty() {
            self.cookies.remove(name).is_some()
        } else {
            self.cookies
                .insert(name.to_owned(), value.to_owned())
                .as_deref()
                != Some(value)
        }
    }

    /// Writes the session to its file, or removes the file when nothing is left.
    pub fn save(&self) -> io::Result<()> {
        let Some(file) = &self.file else {
            return Ok(());
        };
        if self.cookies.is_empty() {
            return match std::fs::remove_file(file) {
                Err(error) if error.kind() != io::ErrorKind::NotFound => Err(error),
                _ => Ok(()),
            };
        }
        if let Some(folder) = file.parent() {
            std::fs::create_dir_all(folder)?;
        }
        let kept: serde_json::Map<String, Value> = self
            .cookies
            .iter()
            .map(|(name, value)| (name.clone(), Value::String(value.clone())))
            .collect();
        write_private(file, &Value::Object(kept).to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(name: &str) -> PathBuf {
        let folder = std::env::temp_dir().join(format!(
            "openware-window-session-{}-{name}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&folder);
        folder
    }

    #[test]
    fn what_the_site_sets_is_sent_back_and_what_it_ends_is_dropped() {
        let mut jar = Jar::default();
        assert_eq!(jar.header(), None);
        assert!(jar.take("__Host-openware_session=abc.DEF-1; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000; Secure"));
        assert!(!jar.take("__Host-openware_session=abc.DEF-1; Path=/; Max-Age=2592000"));
        assert!(jar.take("flow=1; Max-Age=600"));
        assert_eq!(
            jar.header().as_deref(),
            Some("__Host-openware_session=abc.DEF-1; flow=1")
        );
        assert!(jar.take("flow=; Path=/api; HttpOnly; Max-Age=0"));
        assert!(!jar.take("flow=; Max-Age=0"));
        assert!(jar.take("__Host-openware_session=; Max-Age=0"));
        assert_eq!(jar.header(), None);
    }

    #[test]
    fn a_header_that_is_no_cookie_changes_nothing() {
        let mut jar = Jar::default();
        for wrong in [
            "",
            "novalue",
            "=x",
            "a b=c",
            "a=b c",
            "a=\"q\"",
            "a=b\r\nSet-Cookie: c=d",
        ] {
            assert!(!jar.take(wrong), "{wrong:?}");
        }
        assert_eq!(jar.header(), None);
    }

    #[test]
    fn the_session_is_kept_per_channel_and_its_file_goes_when_it_ends() {
        let folder = folder("kept");
        let stable = file(&folder, "stable");
        assert_ne!(stable, file(&folder, "preview"));
        let mut jar = Jar::load(stable.clone());
        assert_eq!(jar.header(), None);
        jar.take("openware_session=token; Max-Age=60");
        jar.save().unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = std::fs::metadata(&stable).unwrap().permissions().mode();
            assert_eq!(mode & 0o777, 0o600);
        }
        assert_eq!(
            Jar::load(stable.clone()).header().as_deref(),
            Some("openware_session=token")
        );
        assert_eq!(Jar::load(file(&folder, "preview")).header(), None);
        jar.take("openware_session=; Max-Age=0");
        jar.save().unwrap();
        assert!(!stable.exists());
        jar.save().unwrap();
        std::fs::write(&stable, "not json").unwrap();
        assert_eq!(Jar::load(stable).header(), None);
        std::fs::remove_dir_all(&folder).unwrap();
    }
}
