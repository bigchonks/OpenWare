//! Shelf Filter, which raises or lowers everything below or above a frequency (audio.shelf).

#[cfg(test)]
mod tests;

use crate::model::effect::{Effect, Field, Process, number};
use crate::model::session::Command;
use crate::shared::filter::{Pass, Section, filter};
use crate::shared::json::Json;

/// Shelf Filter, in Effect > EQ and Filters; its dialog applies it.
pub const SHELF: Effect = Effect {
    fields: &[
        Field::choice(
            "filterType",
            "Filter type",
            &[("Low-shelf", "low-shelf"), ("High-shelf", "high-shelf")],
        ),
        Field::number("frequency", "Frequency (Hz)", (10.0, 10_000.0)).at(1000.0),
        Field::number("amount", "Amount (dB)", (-72.0, 72.0)).at(-6.0),
    ],
    ..Effect::immediate(
        "Shelf Filter",
        "effect.shelf-filter",
        "EQ and Filters",
        Process::Channel(shelve),
    )
};

pub const COMMANDS: [Command; 1] = [Command::applies(&SHELF)];

/// Changes everything below Frequency (Hz), or above it for a high shelf, by Amount (dB).
fn shelve(samples: &mut [f32], settings: &Json, rate: f64) {
    let high = settings.get("filterType").and_then(Json::as_str) == Some("high-shelf");
    let pass = if high { Pass::High } else { Pass::Low };
    let frequency = number(settings, "frequency").min(rate * 0.49);
    let section = Section::shelf(pass, frequency, number(settings, "amount"), rate);
    filter(&[section], samples);
}
