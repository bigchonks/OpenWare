//! Checks that an update is the one the owner signed.

use ed25519_dalek::{Signature, VerifyingKey};
use sha2::{Digest, Sha256};

use super::UpdateError;
use super::feed::Download;

/// The text a download's signature covers.
pub(crate) fn signed_message(tool: &str, version: &str, download: &Download) -> String {
    format!(
        "openware-update-v1\n{tool}\n{version}\n{}\n{}\n{}\n",
        download.os, download.arch, download.sha256
    )
}

pub(crate) fn is_hex(text: &str, length: usize) -> bool {
    text.len() == length && text.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

fn bytes<const N: usize>(hex: &str) -> Option<[u8; N]> {
    if !is_hex(hex, N * 2) {
        return None;
    }
    let mut out = [0u8; N];
    for (index, byte) in out.iter_mut().enumerate() {
        *byte = u8::from_str_radix(hex.get(index * 2..index * 2 + 2)?, 16).ok()?;
    }
    Some(out)
}

/// Refuses a download whose signature the build's key did not make.
pub(crate) fn check_signature(
    public_key: &str,
    tool: &str,
    version: &str,
    download: &Download,
) -> Result<(), UpdateError> {
    let key = bytes::<32>(public_key)
        .and_then(|raw| VerifyingKey::from_bytes(&raw).ok())
        .ok_or(UpdateError::Unsupported)?;
    let signature = download
        .signature
        .as_deref()
        .and_then(bytes::<64>)
        .map(|raw| Signature::from_bytes(&raw))
        .ok_or(UpdateError::Signature)?;
    let message = signed_message(tool, version, download);
    key.verify_strict(message.as_bytes(), &signature)
        .map_err(|_| UpdateError::Signature)
}

/// A running SHA-256 of what has been downloaded.
#[derive(Default)]
pub(crate) struct Hasher(Sha256);

impl Hasher {
    pub fn update(&mut self, chunk: &[u8]) {
        self.0.update(chunk);
    }

    pub fn hex(self) -> String {
        self.0
            .finalize()
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect()
    }
}
