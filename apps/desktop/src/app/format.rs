//! Sizes, dates and times as the window shows them.

use std::time::Duration;

use openware_native::text::{t, t_with};

/// A size in bytes, as the website writes it: `14 MB`, `1.5 GB`.
pub fn bytes(bytes: u64) -> String {
    if bytes < 1024 {
        return format!("{bytes} B");
    }
    let mut value = bytes as f64 / 1024.0;
    let mut unit = 0;
    while value >= 1024.0 && unit < 2 {
        value /= 1024.0;
        unit += 1;
    }
    let text = if value < 10.0 {
        format!("{value:.1}")
    } else {
        format!("{value:.0}")
    };
    format!(
        "{} {}",
        text.trim_end_matches(".0"),
        ["KB", "MB", "GB"][unit]
    )
}

/// The day of an ISO 8601 date and time, such as `2026-11-14`, or nothing when it is not one.
pub fn day(date: &str) -> &str {
    let day = date.get(..10).unwrap_or_default();
    let shaped = day.bytes().enumerate().all(|(at, byte)| match at {
        4 | 7 => byte == b'-',
        _ => byte.is_ascii_digit(),
    });
    if shaped { day } else { "" }
}

/// How long ago the platform last answered, in words.
pub fn ago(since: Duration) -> String {
    let minutes = since.as_secs() / 60;
    match minutes {
        0 => t("status.checked-now"),
        1..60 => t_with("status.checked-minutes", &[("count", &minutes)]),
        _ => t_with("status.checked-hours", &[("count", &(minutes / 60))]),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sizes_read_as_on_the_website() {
        for (size, text) in [
            (0, "0 B"),
            (1023, "1023 B"),
            (1024, "1 KB"),
            (1536, "1.5 KB"),
            (14 * 1024 * 1024, "14 MB"),
            (9_900_000, "9.4 MB"),
            (3 * 1024 * 1024 * 1024, "3 GB"),
            (5000 * 1024 * 1024 * 1024, "5000 GB"),
        ] {
            assert_eq!(bytes(size), text);
        }
    }

    #[test]
    fn only_a_date_gives_a_day() {
        assert_eq!(day("2026-11-14T18:35:20+00:00"), "2026-11-14");
        assert_eq!(day("yesterday at noon"), "");
        assert_eq!(day(""), "");
    }
}
