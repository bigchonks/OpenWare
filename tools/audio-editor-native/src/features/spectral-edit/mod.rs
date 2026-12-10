//! Editing the selected frequencies with the spectral tools of Effect > Spectral Tools
//! (audio.spectral-edit): Spectral Delete, Spectral Edit Multi Tool, Spectral Edit Parametric EQ
//! and Spectral Edit Shelves. Each works on the selected frequencies of the selected time.

mod clear_band;
#[cfg(test)]
mod tests;

use crate::model::band::Band;
use crate::model::effect::{Effect, Field, Process, number, set};
use crate::model::project::Project;
use crate::model::session::Command;
use crate::shared::filter::{Pass, Section, butterworth, filter};
use crate::shared::json::Json;
use clear_band::clear_band;

/// The submenu of the Effect menu that holds the spectral tools.
const GROUP: &str = "Spectral Tools";

/// The message a spectral tool gives while no frequencies are selected.
const NO_BAND: &str = "To use the spectral tools, make a spectral selection first: drag in a \
    spectrogram, or type frequencies into the Spectral Selection toolbar.";

/// The message Spectral Edit Parametric EQ gives while only one edge of the band is set.
const NO_CENTER: &str = "Spectral Edit Parametric EQ needs a spectral selection with both a low \
    and a high frequency, so that the band has a centre.";

/// The order of the filters Spectral Edit Multi Tool cuts with when only one edge is set, which
/// fall by 48 dB per octave beyond it.
const PASS_ORDER: usize = 8;

/// The share of the rate the filters stay below, short of half of it.
const HIGHEST_SHARE: f64 = 0.49;

/// Gain (dB) of the Parametric EQ and the Shelves.
const GAIN: Field = Field::number("gain", "Gain (dB)", (-24.0, 24.0)).plain();

/// Spectral Delete, with no dialog: removes the selected frequencies.
pub const SPECTRAL_DELETE: Effect = spectral_tool(
    Effect::immediate(
        "Spectral Delete",
        "effect.spectral-delete",
        GROUP,
        Process::Channel(spectral_delete),
    ),
    needs_band,
);

/// Spectral Edit Multi Tool, with no dialog: a notch for a band with both edges, a high-pass with
/// only a low edge and a low-pass with only a high edge.
pub const SPECTRAL_MULTI_TOOL: Effect = spectral_tool(
    Effect::immediate(
        "Spectral Edit Multi Tool",
        "effect.spectral-multi-tool",
        GROUP,
        Process::Channel(multi_tool),
    ),
    needs_band,
);

/// Spectral Edit Parametric EQ: raises or lowers the selected frequencies by Gain (dB).
pub const SPECTRAL_PARAMETRIC_EQ: Effect = Effect {
    fields: &[GAIN],
    ..spectral_tool(
        Effect::immediate(
            "Spectral Edit Parametric EQ",
            "effect.spectral-parametric-eq",
            GROUP,
            Process::Channel(parametric_eq),
        ),
        needs_center,
    )
};

/// Spectral Edit Shelves: raises or lowers the frequencies below the band's low edge and above
/// its high edge by Gain (dB).
pub const SPECTRAL_SHELVES: Effect = Effect {
    fields: &[GAIN],
    ..spectral_tool(
        Effect::immediate(
            "Spectral Edit Shelves",
            "effect.spectral-shelves",
            GROUP,
            Process::Channel(shelves),
        ),
        needs_band,
    )
};

pub const COMMANDS: [Command; 4] = [
    Command::applies(&SPECTRAL_DELETE),
    Command::applies(&SPECTRAL_MULTI_TOOL),
    Command::applies(&SPECTRAL_PARAMETRIC_EQ),
    Command::applies(&SPECTRAL_SHELVES),
];

/// `effect` as a spectral tool: its settings carry the selected frequencies, and `unready` says
/// why it cannot apply to them.
const fn spectral_tool(effect: Effect, unready: fn(&Project) -> Option<String>) -> Effect {
    Effect {
        opening: carry_band,
        unready,
        ..effect
    }
}

/// The name of the message that shows `problem`, when it is a spectral tool's: Spectral Tools.
pub fn titled(problem: &str) -> Option<&'static str> {
    [NO_BAND, NO_CENTER].contains(&problem).then_some(GROUP)
}

/// Puts the selected frequencies into a spectral tool's `settings`, which its process reads.
fn carry_band(project: &Project, settings: &mut Json) {
    for (edge, hz) in project.selection.band.members() {
        set(settings, edge, hz);
    }
}

/// The Spectral Tools message while no frequencies are selected.
fn needs_band(project: &Project) -> Option<String> {
    project.selection.band.is_empty().then(|| NO_BAND.into())
}

/// The Spectral Tools message while the band lacks an edge, and so a centre.
fn needs_center(project: &Project) -> Option<String> {
    let band = project.selection.band;
    match (band.is_empty(), band.center()) {
        (true, _) => Some(NO_BAND.into()),
        (false, None) => Some(NO_CENTER.into()),
        (false, Some(_)) => None,
    }
}

/// The selected frequencies `settings` carry, each kept below half of `rate`.
fn carried_band(settings: &Json, rate: f64) -> Band {
    let edge = |name: &str| {
        let hz = settings.get(name).and_then(Json::as_f64);
        hz.map(|hz| hz.min(rate * HIGHEST_SHARE))
    };
    Band {
        low: edge("low"),
        high: edge("high"),
    }
}

/// Removes the selected frequencies from `samples`.
fn spectral_delete(samples: &mut [f32], settings: &Json, rate: f64) {
    let band = carried_band(settings, rate);
    clear_band(samples, (band.low, band.high), rate);
}

/// Cuts the selected frequencies out of `samples` with a notch, or what lies below the low edge or
/// above the high edge when only that edge is set.
fn multi_tool(samples: &mut [f32], settings: &Json, rate: f64) {
    let band = carried_band(settings, rate);
    let sections = match (band.low, band.high, band.center()) {
        (Some(low), Some(high), Some(center)) => {
            let q = center / (high - low);
            vec![Section::notch(center, q, rate)]
        }
        (Some(low), None, _) => butterworth(Pass::High, PASS_ORDER, low, rate),
        (None, Some(high), _) => butterworth(Pass::Low, PASS_ORDER, high, rate),
        _ => Vec::new(),
    };
    filter(&sections, samples);
}

/// Raises or lowers the selected frequencies of `samples` by Gain (dB), most at the band's centre
/// and half as much at its edges.
fn parametric_eq(samples: &mut [f32], settings: &Json, rate: f64) {
    let band = carried_band(settings, rate);
    let (Some(center), Some(octaves)) = (band.center(), band.octaves()) else {
        return;
    };
    let q = 1.0 / (2.0 * (std::f64::consts::LN_2 / 2.0 * octaves).sinh());
    let section = Section::peak(center, q, number(settings, "gain"), rate);
    filter(&[section], samples);
}

/// Raises or lowers the frequencies of `samples` below the band's low edge and above its high
/// edge by Gain (dB).
fn shelves(samples: &mut [f32], settings: &Json, rate: f64) {
    let band = carried_band(settings, rate);
    let gain = number(settings, "gain");
    let low = band.low.map(|hz| Section::shelf(Pass::Low, hz, gain, rate));
    let high = band
        .high
        .map(|hz| Section::shelf(Pass::High, hz, gain, rate));
    let sections: Vec<Section> = low.into_iter().chain(high).collect();
    filter(&sections, samples);
}
