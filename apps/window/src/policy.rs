//! Where the window's page may send the person. The page is the program's own, so the website
//! is always somewhere else: an address the page opens goes to the person's browser, and the
//! website's sign-in page for this app starts a sign-in instead.

use url::Url;

/// The site's page that signs an app in.
const SIGN_IN: &str = "/account/app";

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Site {
    origin: String,
    app: String,
}

/// What a request for a new window leads to. The program never makes a second window.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Opened {
    /// The page asks to sign the window in, with the challenge it made.
    SignIn {
        challenge: String,
    },
    /// An address for the system's browser.
    Browser(String),
    Refused,
}

fn is_challenge(text: &str) -> bool {
    text.len() == 64
        && text
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

/// The scheme, host and port of an address the web can reach, such as `https://openware.example`.
fn origin_of(address: &str) -> Option<String> {
    let url = Url::parse(address).ok()?;
    matches!(url.scheme(), "https" | "http")
        .then(|| url.origin().ascii_serialization())
        .filter(|origin| origin != "null")
}

fn encoded(text: &str) -> String {
    url::form_urlencoded::byte_serialize(text.as_bytes()).collect()
}

/// Where a request for a new window goes when it is no sign-in: an address of the web goes to
/// the person's browser, and nothing else is opened.
pub fn outside(address: &str) -> Opened {
    match Url::parse(address) {
        Ok(url) if matches!(url.scheme(), "https" | "http") => Opened::Browser(url.into()),
        _ => Opened::Refused,
    }
}

impl Site {
    /// The window of `app` on the site at `shell`, the site's address without a path.
    pub fn new(shell: &str, app: &str) -> Option<Self> {
        Some(Self {
            origin: origin_of(shell)?,
            app: app.to_owned(),
        })
    }

    pub fn origin(&self) -> &str {
        &self.origin
    }

    pub fn app(&self) -> &str {
        &self.app
    }

    /// Whether `address` is a page of the site.
    pub fn within(&self, address: &str) -> bool {
        origin_of(address).is_some_and(|origin| origin == self.origin)
    }

    /// Where the page's request for a new window at `address` goes.
    pub fn opened(&self, address: &str) -> Opened {
        let Opened::Browser(outside) = outside(address) else {
            return Opened::Refused;
        };
        let Ok(url) = Url::parse(address) else {
            return Opened::Refused;
        };
        if !self.within(address) || url.path() != SIGN_IN {
            return Opened::Browser(outside);
        }
        let field = |name: &str| {
            let found = url.query_pairs().find(|(key, _)| key == name);
            found.map(|(_, value)| value.into_owned())
        };
        match (field("challenge"), field("app")) {
            (Some(challenge), Some(app)) if is_challenge(&challenge) && app == self.app => {
                Opened::SignIn { challenge }
            }
            _ => Opened::Refused,
        }
    }

    /// The page that asks the person, in their browser, whether to sign this window in.
    pub fn sign_in_page(&self, challenge: &str, port: u16, state: &str, device: &str) -> String {
        format!(
            "{}{SIGN_IN}?challenge={challenge}&port={port}&state={state}&device={}&app={}",
            self.origin,
            encoded(device),
            self.app
        )
    }

    /// The page the browser is sent on to once it has come back: `return`, `cancelled` or
    /// `failed`. It names the app, so the page speaks of it and not of the Openware app.
    pub fn ending(&self, name: &str) -> String {
        format!("{}{SIGN_IN}/{name}?app={}", self.origin, self.app)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const CHALLENGE: &str = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";

    fn site() -> Site {
        Site::new("https://openware.example/", "pdf-toolkit").unwrap()
    }

    #[test]
    fn a_site_is_an_address_the_web_reaches() {
        assert_eq!(site().origin(), "https://openware.example");
        let local = Site::new("http://127.0.0.1:4173/", "notes").unwrap();
        assert_eq!(local.origin(), "http://127.0.0.1:4173");
        for other in [
            "",
            "openware.example",
            "file:///etc/passwd",
            "javascript:alert(1)",
            "data:text/html,x",
        ] {
            assert_eq!(Site::new(other, "notes"), None, "{other}");
        }
    }

    #[test]
    fn only_the_site_itself_is_within_it() {
        let site = site();
        for inside in [
            "https://openware.example/t/pdf-toolkit",
            "https://openware.example:443/account",
            "https://OPENWARE.example/",
        ] {
            assert!(site.within(inside), "{inside}");
        }
        for outside in [
            "http://openware.example/t/pdf-toolkit",
            "https://openware.example.evil.test/",
            "https://openware.example@evil.test/",
            "https://evil.test/https://openware.example/",
            "https://pdf-toolkit.tools.example/",
            "https://openware.example:8443/",
            "about:blank",
            "not an address",
        ] {
            assert!(!site.within(outside), "{outside}");
        }
    }

    #[test]
    fn a_new_window_goes_to_the_browser_and_the_sign_in_page_starts_a_sign_in() {
        let site = site();
        assert_eq!(
            site.opened("https://example.org/a?b=c"),
            Opened::Browser("https://example.org/a?b=c".to_owned())
        );
        assert_eq!(
            site.opened("https://openware.example/apps/pdf-toolkit"),
            Opened::Browser("https://openware.example/apps/pdf-toolkit".to_owned())
        );
        let asked =
            format!("https://openware.example/account/app?challenge={CHALLENGE}&app=pdf-toolkit");
        assert_eq!(
            site.opened(&asked),
            Opened::SignIn {
                challenge: CHALLENGE.to_owned()
            }
        );
        // Whatever else the address carries is not passed on: the program adds its own.
        let padded = format!("{asked}&port=80&state=x&device=y");
        assert!(matches!(site.opened(&padded), Opened::SignIn { .. }));
    }

    #[test]
    fn without_a_site_an_address_of_the_web_still_goes_to_the_browser() {
        assert_eq!(
            outside("https://openware.example/account/app?challenge=x&app=notes"),
            Opened::Browser(
                "https://openware.example/account/app?challenge=x&app=notes".to_owned()
            )
        );
        for refused in [
            "file:///etc/passwd",
            "javascript:alert(1)",
            "openware://localhost/",
            "x",
        ] {
            assert_eq!(outside(refused), Opened::Refused, "{refused}");
        }
    }

    #[test]
    fn a_sign_in_for_another_app_or_without_a_challenge_is_refused() {
        let site = site();
        for asked in [
            format!("https://openware.example/account/app?challenge={CHALLENGE}&app=notes"),
            format!("https://openware.example/account/app?challenge={CHALLENGE}"),
            "https://openware.example/account/app?challenge=abc&app=pdf-toolkit".to_owned(),
            format!(
                "https://openware.example/account/app?challenge={}&app=pdf-toolkit",
                CHALLENGE.to_uppercase()
            ),
            "https://openware.example/account/app".to_owned(),
            "file:///etc/passwd".to_owned(),
            "javascript:alert(1)".to_owned(),
            "mailto:a@example.org".to_owned(),
            "not an address".to_owned(),
        ] {
            assert_eq!(site.opened(&asked), Opened::Refused, "{asked}");
        }
        // The same page on another site is only another address.
        let elsewhere =
            format!("https://evil.test/account/app?challenge={CHALLENGE}&app=pdf-toolkit");
        assert_eq!(site.opened(&elsewhere), Opened::Browser(elsewhere.clone()));
    }

    #[test]
    fn the_sign_in_page_carries_what_the_browser_needs_to_come_back() {
        let page = site().sign_in_page(CHALLENGE, 49152, "ab12", "Ada's PC & more");
        assert_eq!(
            page,
            format!(
                "https://openware.example/account/app?challenge={CHALLENGE}&port=49152&state=ab12&device=Ada%27s+PC+%26+more&app=pdf-toolkit"
            )
        );
        assert_eq!(
            site().ending("return"),
            "https://openware.example/account/app/return?app=pdf-toolkit"
        );
    }
}
