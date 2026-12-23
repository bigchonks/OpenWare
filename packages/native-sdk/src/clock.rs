//! The time. Use this in place of `std::time`, whose clocks stop a browser page's program.

pub use web_time::{Duration, Instant};

/// The time since the start of 1970, in UTC.
pub fn now() -> Duration {
    let start = web_time::SystemTime::UNIX_EPOCH;
    // A computer whose clock is set before 1970 is taken to be at its start.
    web_time::SystemTime::now()
        .duration_since(start)
        .unwrap_or_default()
}
