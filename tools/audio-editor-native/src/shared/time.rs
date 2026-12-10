//! Times as the toolbars show them.

/// A time as hh:mm:ss.mmm, such as 00:00:00.250.
pub fn format_time(seconds: f64) -> String {
    let millis = (seconds.max(0.0) * 1000.0).round() as u64;
    let (hours, minutes) = (millis / 3_600_000, millis / 60_000 % 60);
    let (seconds, millis) = (millis / 1000 % 60, millis % 1000);
    format!("{hours:02}:{minutes:02}:{seconds:02}.{millis:03}")
}

/// A time typed as hh:mm:ss.mmm, mm:ss or a number of seconds.
pub fn parse_time(text: &str) -> Option<f64> {
    let part = |part: &str| part.trim().parse::<f64>().ok().filter(|part| *part >= 0.0);
    let mut parts = text.trim().split(':').map(part);
    let seconds = parts.try_fold(0.0, |total, part| Some(total * 60.0 + part?))?;
    Some(seconds).filter(|seconds| seconds.is_finite())
}
