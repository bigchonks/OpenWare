//! Owner-defined fuel benchmark: the Adler-32 checksum of 1 MB.

use example_core::adler32;
use std::hint::black_box;
use std::io::Write;

fn main() -> std::io::Result<()> {
    let data: Vec<u8> = (0..1_000_000_u32).map(|i| (i % 251) as u8).collect();
    if std::env::var_os("OPENWARE_SETUP_ONLY").is_some() {
        return Ok(());
    }
    let checksum = adler32(black_box(&data));
    writeln!(std::io::stdout(), "{checksum}")
}
