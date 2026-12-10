//! The time now and dates written as the Timer Recording dialog and recorded track names show
//! them, such as 2026-11-18 20:30:00, in UTC.

use crate::shared::time::parse_time;
use std::time::{SystemTime, UNIX_EPOCH};

/// The time now, in seconds since the Unix epoch.
pub fn now() -> f64 {
    let since = SystemTime::now().duration_since(UNIX_EPOCH);
    since.map_or(0.0, |since| since.as_secs_f64())
}

/// Unix `seconds` as UTC 2026-11-18 20:30:00.
pub fn date_time(seconds: f64) -> String {
    let days = (seconds / 86_400.0).floor() as i64 + 719_468;
    let time = seconds.rem_euclid(86_400.0) as i64;
    let (era, day) = (days.div_euclid(146_097), days.rem_euclid(146_097));
    let year = (day - day / 1460 + day / 36_524 - day / 146_096) / 365;
    let day = day - (365 * year + year / 4 - year / 100);
    let month = (5 * day + 2) / 153;
    let (day, month) = (day - (153 * month + 2) / 5 + 1, (month + 2) % 12 + 1);
    let year = year + era * 400 + i64::from(month <= 2);
    let (hours, minutes, seconds) = (time / 3600, time / 60 % 60, time % 60);
    format!("{year:04}-{month:02}-{day:02} {hours:02}:{minutes:02}:{seconds:02}")
}

/// Inverse of date_time.
pub fn parse_date_time(text: &str) -> Option<f64> {
    let (date, time) = text.trim().split_once(' ')?;
    let parts: Result<Vec<i64>, _> = date.split('-').map(str::parse).collect();
    let [year, month, day] = parts.ok()?[..] else {
        return None;
    };
    let month = Some(month).filter(|month| (1..=12).contains(month))?;
    let year = year - i64::from(month <= 2);
    let era = year.div_euclid(400);
    let year = year - era * 400;
    let day = (153 * ((month + 9) % 12) + 2) / 5 + day - 1;
    let days = era * 146_097 + year * 365 + year / 4 - year / 100 + day - 719_468;
    Some(days as f64 * 86_400.0 + parse_time(time)?)
}
